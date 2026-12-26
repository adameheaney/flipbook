import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { TokensAtContext } from '../../preview/Preview';
import { shellPreviewKey, shellsStamp } from '../../shells';
import { itemDrawKey } from '../../tokenShowcase';
import { tuneKey } from '../../tuning';
import { cardOfVersion, versionCards } from '../item/history';
import { VersionDetails } from '../item/VersionDetails';
import { Situations } from '../item/PartPage';
import { PlayPanel } from '../item/PlayPanel';
import { usePlay } from '../item/usePlay';
import { useDoing } from '../item/useDoing';
import { RotateCcw } from '../icons';
import { useLive, useShortcuts, useTools } from '../shell/context';
import { PageHead } from '../shell/Page';
import { spoken, waitingRounds } from '../shell/places';
import { Trouble } from '../shell/States';
import { go } from '../shell/useAddress';
import { Button, Dialog } from '../ui';
import { ForAgent, useToAgent } from '../shell/ForAgent';
import { useCrashes, useFailure } from './Cover';
import { crashFailure, isBroken, mendAsk } from './failures';
import { NOW, examplesOf, listed, stepCard } from './cards';
import type { StageProps } from './Flip';
import { RoundMenu } from './RoundMenu';
import { TryIt } from './Side';
import { Pile, ViewMenu } from './Stage';
import { Strip } from './Strip';
import { useSpecs } from './useRound';

const none = () => '';
const NO_VARS = {};

export function Earlier({ place, artifact, kind, name, tokens, story, onList, details, showing, past }: StageProps) {
  const { api, live, look: looks, tunes } = useTools();
  const { runs, project } = useLive();
  const look = useSyncExternalStore(looks.subscribe, looks.get);
  const { busy, doing, back, undoStep } = useDoing(story.again);
  const list = story.versions?.versions;
  const artifacts = project!.artifacts;
  const cards = useMemo(() => {
    const shell = shellsStamp(artifacts);
    return versionCards(list ?? [], artifact, kind, name).map((c) => ({ ...c, mark: c.id === NOW ? itemDrawKey(artifact!.spec, shellPreviewKey(artifact!.spec, artifacts, kind)) : `${c.mark}-${shell}` }));
  }, [list, artifact, artifacts, kind, name]);
  const version = list?.find((v) => v.id === place.version);
  const at = cardOfVersion(version);
  const card = cards.find((c) => c.id === at);
  const drawn = useMemo(() => (card ? [card] : []), [card]);
  const specOf = useSpecs(drawn, artifact);
  useEffect(() => showing(at), [at]);
  const part = kind === 'component';
  const spec = specOf(card) ?? artifact?.spec ?? null;
  const examples = useMemo(() => examplesOf(spec), [spec]);
  const [tried, setTried] = useState(version?.view ?? '');
  const playing = usePlay(part ? spec : null, version?.view);
  const example = part ? playing.play.example : examples.some((x) => x.id === tried) ? tried : (examples[0]?.id ?? '');
  const [epoch, setEpoch] = useState(0);
  const [then, setThen] = useState(false);
  const toAgent = useToAgent();
  const [asking, setAsking] = useState<'' | 'all' | 'look'>('');
  const unloaded = useFailure(card?.dir ?? '');
  const crashes = useCrashes(card?.dir ?? '');
  const before = useRef('');
  if (at && at !== NOW) before.current = at;

  const current = list?.find((v) => v.live);
  const show = (id: string) => {
    const to = id === NOW ? current?.id : id;
    if (to) go({ ...place, version: to }, { replace: true });
  };
  const close = () => go({ ...place, version: '' });
  const press = useRef<(key: string) => void>(() => {});
  press.current = (key) => {
    if (key === 'ArrowRight') return show(stepCard(cards, at, 1));
    if (key === 'ArrowLeft') return show(stepCard(cards, at, -1));
    if (key === 'X') return show(at === NOW ? before.current || cards.filter((c) => c.id !== NOW).at(-1)?.id || '' : NOW);
    const x = (part ? playing.examples : examples)[Number(key) - 1];
    if (x) (part ? playing.tryWith : setTried)(x.id);
  };
  const [keys] = useState(() => ['ArrowRight', 'ArrowLeft', 'X', ...'123456789'].map((k) => ({ keys: k, label: '', stage: true, run: () => press.current(k) })));
  useShortcuts(keys);

  if (!list || !version || !card) {
    return (
      <Trouble quiet title="That version isn’t here" line={`The versions of ${spoken(name)} that are kept are in its history.`}>
        {past('History')}
        <Button onClick={close}>Open {spoken(name)}</Button>
      </Trouble>
    );
  }

  const use = (part: 'all' | 'look') =>
    doing(part, async (from) => {
      const out = await api.post<{ n: number; step?: string }>('versions/restore', { kind, name, id: version.id, part });
      await live.retry();
      const { approvedFrom } = live.get().project?.artifacts.find((a) => a.kind === kind && a.name === name)?.spec ?? {};
      tunes.clear(tuneKey({ approved: { kind, name, from: approvedFrom } }));
      await story.again();
      if (window.location.hash === from) go({ ...place, version: `v${out.n}` }, { replace: true });
      back(part === 'look' ? `You have the look of version ${version.n} again, with today’s examples` : `Version ${version.n} is what you have now`, undoStep(out.step), () => go({ ...place, version: version.id }, { replace: true }));
    });
  const lost = isBroken(unloaded) ? unloaded : undefined;
  const [crashed] = crashes;
  const broken = lost ?? (crashed && crashFailure(name, { example: crashed[0], said: crashed[1] }));
  const failing = examples.filter((x) => crashes.has(x.id)).map((x) => x.label);
  const settle = (part: 'all' | 'look') => (broken ? setAsking(part) : void use(part));
  const waiting = waitingRounds(runs).some((r) => r.kind === kind && r.name === name);
  const single = look.paper === 'dark' ? 'dark' : 'light';
  const tokensOf = (id: string) => {
    const had = then ? list.find((v) => v.id === id)?.tokensAt : null;
    return had && !had.live ? had.id : undefined;
  };
  const shown = { kind, name, tokens };

  return (
    <>
      {details && createPortal(
        <VersionDetails key={version.id} kind={kind} name={name} version={version} versions={list} runs={runs} then={then} setThen={setThen} again={story.again} useLook={version.lookOnly ? () => settle('look') : undefined} busy={busy === 'look'}>
          {part ? <PlayPanel spec={specOf(card)} dir={card.dir} playing={playing} /> : <TryIt examples={examples} example={example} tryWith={setTried} />}
        </VersionDetails>,
        details,
      )}
      <PageHead title={spoken(name)} past={past(`Version ${version.n}`)} onList={onList} tools={<ViewMenu kind={kind} />} menu={<RoundMenu title={spoken(name)} reload={() => setEpoch(epoch + 1)} />} />
      <div className="fb-solo">
        <Pile {...shown} cards={cards} at={at} example={example} epoch={epoch} tokensOf={(c) => tokensOf(c.id)} playedOf={part ? (c) => playing.drawn(specOf(c)) : undefined} />
        {part && (
          <TokensAtContext.Provider value={tokensOf(card.id)}>
            <Situations card={card} name={name} tokens={tokens} vars={NO_VARS} examples={playing.examples} example={example} tryWith={playing.tryWith} />
          </TokensAtContext.Provider>
        )}
      </div>
      <Strip {...shown} cards={cards} at={at} example={example} paper={single} questions={[]} picked={none} chosen={() => false} best={() => false} label="Versions of this design" where={<span>Earlier versions</span>} ask={() => {}} choose={show}>
        <Button onClick={close}>{waiting ? 'Back to what’s new' : 'Close'}</Button>
        {!version.live && <Button look={broken ? 'plain' : 'main'} icon={RotateCcw} busy={busy === 'all'} onClick={() => settle('all')}>{broken ? 'Use it anyway' : 'Use this again'}</Button>}
      </Strip>
      <Dialog open={Boolean(asking && broken)} title={lost || !failing.length ? `Version ${version.n} can’t be drawn anymore` : `Part of version ${version.n} can’t be drawn anymore`} onClose={() => setAsking('')} actions={
        <>
          <Button onClick={() => setAsking('')}>Cancel</Button>
          <Button onClick={() => {
            const part = asking || 'all';
            setAsking('');
            void use(part);
          }}>Use it anyway</Button>
          {broken && <ForAgent look="main" onClick={() => {
            setAsking('');
            void toAgent(mendAsk(name, card.dir, broken));
          }} />}
        </>
      }>
        <p>{lost || !failing.length ? '' : `These examples stop with an error: ${listed(failing)}. `}The parts it uses have most likely changed since. If you use it anyway, {spoken(name)} {asking === 'look' ? 'may break' : 'breaks'} the same way until it is fixed or you undo it.</p>
        <p>Your agent can bring this version back so it works with today’s parts.</p>
      </Dialog>
    </>
  );
}
