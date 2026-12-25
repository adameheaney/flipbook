import { useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { Compass, Copy, Plus, X } from '../icons';
import { placeOf } from '../shell/address';
import { boardAsk } from '../shell/asks';
import { useCopy, useTools } from '../shell/context';
import { Trouble, TryAgain } from '../shell/States';
import { go } from '../shell/useAddress';
import { Button, IconButton, TextLink } from '../ui';
import { Blank } from '../shell/Blank';
import { DocHead } from './Heads';
import { PinDialog, type Given, type PinWords } from './PinDialog';
import { Card, PinPicture, pinLine } from './Pictures';
import { allIdeas, urlIn } from './ideas';
import { useBoard } from './useBoard';
import { useDraft } from './useDraft';
import { useKept } from './useKept';
import { CardsWait } from './Waits';

const explore = () => go(placeOf('direction', { tab: 'mood', item: 'explore' }));
const pictureIn = (data: DataTransfer | null) => [...(data?.files ?? [])].find((f) => f.type.startsWith('image/'));

export function MoodPage({ onList }: { onList?: () => void }) {
  const { ideas: store, toasts } = useTools();
  const { data: catalog, error: lost } = useKept(store);
  const board = useBoard();
  const copy = useCopy();
  const [given, setGiven] = useState<Given | null>(null);
  const { draft: left, set: setLeft } = useDraft<Given>('pin');
  const [over, setOver] = useState(false);
  const now = useRef(given);
  now.current = given;
  const entries = useMemo(() => new Map(catalog ? allIdeas(catalog).map((e) => [e.id, e]) : []), [catalog]);
  const take = (data: DataTransfer | null) => {
    const file = pictureIn(data);
    const link = file ? '' : urlIn(data?.getData('text/uri-list') || data?.getData('text/plain') || '');
    if (!file && !link) return false;
    setGiven((was) => (was && file ? { ...was, file } : { file, link }));
    return true;
  };
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if (now.current ? now.current.pin?.kind === 'pick' || !pictureIn(e.clipboardData) : (e.target as HTMLElement).closest?.('input, textarea, dialog')) return;
      if (take(e.clipboardData)) e.preventDefault();
    };
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, []);
  const drag = {
    onDragOver: (e: DragEvent) => {
      e.preventDefault();
      if (!given) setOver(true);
    },
    onDragLeave: (e: DragEvent) => void (!e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      if (!given) take(e.dataTransfer);
    },
  };
  useEffect(() => {
    if (!left || given) return;
    setGiven(left);
    setLeft(null);
  });
  const close = (words?: PinWords) => {
    setGiven(null);
    if (!words) return;
    const back = { pin: given!.pin, words };
    toasts.show({ text: back.pin ? 'Left it as it was' : 'Not added', action: { label: 'Undo', run: () => { setLeft(back); go(placeOf('direction', { tab: 'mood' })); } } });
  };
  const { data, error, pins } = board;
  const head = (
    <DocHead title="Mood board" line="What this product should feel like. Your agent looks here before every round." onList={onList}>
      <Button icon={Plus} disabled={!data} onClick={() => setGiven({})}>Add your own</Button>
      <Button look="main" icon={Compass} onClick={explore}>Explore ideas</Button>
      <p className="fb-mood-holds">Looks, libraries, apps, motion and sites</p>
    </DocHead>
  );
  if (!data && !error) return <div className="fb-mood">{head}<CardsWait label="Reading your board" wall /></div>;
  if (!data) return <Trouble title="Your board didn’t load" line="What is on it is safe in your workspace." said={error}><TryAgain then={board.again} /></Trouble>;
  if (data.broken) return <Trouble title="Your board can’t be read" line="Something changed board.json into a shape Flipbook doesn’t know. Nothing is lost: fix the file, or ask your agent to." where="board.json" said={data.problems.join('\n')}><Button look="main" icon={Copy} onClick={() => void copy(boardAsk(data.problems, true))}>Copy for your agent</Button><TryAgain then={board.again} main={false} /></Trouble>;
  const dialog = given && <PinDialog key={given.pin?.id ?? 'new'} given={given} entry={given.pin?.pick ? entries.get(given.pin.pick) : undefined} ideas={{ data: catalog, error: lost, again: store.load }} board={board} close={close} />;
  const problems = data.problems.length > 0 && (
    <details className="fb-mood-problems">
      <summary>{data.problems.length === 1 ? 'One thing on your board couldn’t be read' : `${data.problems.length} things on your board couldn’t be read`}</summary>
      <ul>{data.problems.map((p) => <li key={p}>{p}</li>)}</ul>
      <Button icon={Copy} onClick={() => void copy(boardAsk(data.problems, false))}>Copy for your agent</Button>
    </details>
  );
  if (!pins.length) {
    return (
      <div className="fb-mood" data-over={over || undefined} {...drag}>
        <Blank kind="mood" title="Nothing on the board yet" line="Put up what this product should feel like. Your agent looks here before every round. You can drop or paste a picture or a link.">
          <Button look="main" icon={Compass} onClick={explore}>Explore ideas</Button>
          <Button icon={Plus} onClick={() => setGiven({})}>Add your own</Button>
          <p className="fb-mood-holds">Explore ideas has ready-made looks, component libraries, design systems and well-known apps, ways of moving, and sites worth a look.</p>
          {problems}
        </Blank>
        {dialog}
      </div>
    );
  }
  return (
    <div className="fb-mood" data-over={over || undefined} {...drag}>
      {head}
      {problems}
      {!catalog && lost && pins.some((p) => p.kind === 'pick') && <p className="fb-mood-lost" role="alert">Some pictures didn’t load. <TextLink onClick={() => void store.load()}>Try again</TextLink></p>}
      <div className="fb-wallpaper">
        {pins.toReversed().map((pin) => (
          <Card key={pin.id} name={pin.title} line={pinLine(pin)} kind={pin.type ?? 'find'} onOpen={() => setGiven({ pin })} picture={(playing) => <PinPicture pin={pin} entry={pin.pick ? entries.get(pin.pick) : undefined} playing={playing} ideas={catalog ? 'here' : lost ? 'failed' : 'reading'} />}>
            <IconButton label={`Take ${pin.title} off your board`} icon={X} disabled={board.waits(pin.pick ?? pin.id)} onClick={() => board.remove(pin)} />
          </Card>
        ))}
      </div>
      {dialog}
    </div>
  );
}
