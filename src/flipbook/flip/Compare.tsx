import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { shellPreviewKey, shellsStamp } from '../../shells';
import { itemDrawKey } from '../../tokenShowcase';
import { Blend, GalleryHorizontal, LayoutGrid } from '../icons';
import { comparedCards, inBoth, type Way } from '../item/compare';
import { useLive, useShortcuts, useTools } from '../shell/context';
import { StageChip } from '../item/StageChip';
import { PageHead } from '../shell/Page';
import { spoken } from '../shell/places';
import { Trouble } from '../shell/States';
import { go } from '../shell/useAddress';
import { Button, Segments } from '../ui';
import { NOW, examplesOf, stepCard } from './cards';
import type { StageProps } from './Flip';
import { widthIn } from './look';
import { Pair } from './Pair';
import { TryIt } from './Side';
import { Pile, ViewMenu } from './Stage';
import { RoundMenu } from './RoundMenu';
import { Strip } from './Strip';
import { useSpecs } from './useRound';

const none = () => '';
const SAID: Record<Way, string> = {
  flip: 'Both sit in the same spot. Flip between them with X or the arrow keys, and whatever changes is different.',
  side: 'Both scroll together, so the same part stays in view.',
  differences: 'One is laid over the other. What is the same disappears, and what is left differs.',
};

export function Compare({ place, artifact, kind, name, tokens, story, onList, details, showing, past }: StageProps) {
  const { look: looks } = useTools();
  const { project } = useLive();
  const look = useSyncExternalStore(looks.subscribe, looks.get);
  const artifacts = project!.artifacts;
  const design = story.versions?.design;
  const list = story.versions?.versions;
  const cards = useMemo(() => {
    const shell = shellsStamp(artifacts, artifact);
    return comparedCards(list ?? [], design, artifact, kind, name).map((c) => ({ ...c, mark: c.id === NOW ? itemDrawKey(artifact!.spec, shellPreviewKey(artifact!.spec, artifacts, kind)) : `${c.mark}-${shell}` }));
  }, [list, design, artifact, artifacts, kind, name]);
  const specOf = useSpecs(cards, artifact);
  const [way, setWay] = useState<Way>('flip');
  const [wanted, setWanted] = useState('');
  const at = (cards.find((c) => c.id === wanted) ?? cards[0])?.id ?? '';
  useEffect(() => showing(at), [at]);
  const size = artifact?.spec.size;
  const had = specOf(cards[0]);
  const examples = useMemo(() => inBoth(examplesOf(artifact?.spec ?? null), had && examplesOf(had)), [artifact, had]);
  const [tried, setTried] = useState('');
  const example = examples.some((x) => x.id === tried) ? tried : (examples[0]?.id ?? '');
  const [epoch, setEpoch] = useState(0);
  const show = (id: string) => {
    setWay('flip');
    setWanted(id);
  };
  const press = useRef<(key: string) => void>(() => {});
  press.current = (key) => {
    const x = examples[Number(key) - 1];
    if (x) return setTried(x.id);
    if (!/^\d$/.test(key)) show(stepCard(cards, at, 1));
  };
  const [keys] = useState(() => ['ArrowRight', 'ArrowLeft', 'X', ...'123456789'].map((k) => ({ keys: k, label: '', stage: true, run: () => press.current(k) })));
  useShortcuts(keys);

  const close = () => go({ ...place, version: '' });
  if (!cards.length) {
    return (
      <Trouble quiet title="Nothing to compare" line={`${spoken(name)} isn’t drawn from your app, or it was never designed here.`}>
        {past('History')}
        <Button onClick={close}>Open {spoken(name)}</Button>
      </Trouble>
    );
  }
  const single = look.paper === 'dark' ? 'dark' : 'light';
  const shown = { kind, name, tokens };
  return (
    <>
      {details && createPortal(
        <>
          <h2>Design and app</h2>
          <p>{SAID[way]}</p>
          <TryIt examples={examples} example={example} tryWith={setTried} />
          <section>
            <h3>What is compared</h3>
            <p>The design you approved before it was built, and your app’s code now. Both use today’s tokens and today’s version of the components inside them.</p>
          </section>
        </>,
        details,
      )}
      <PageHead title={spoken(name)} stage={artifact && <StageChip artifact={artifact} />} past={past('History')} about="Compared with its design" menu={<RoundMenu title={spoken(name)} reload={() => setEpoch(epoch + 1)} />} onList={onList} tools={
        <>
          <Segments label="How to compare" value={way} onChange={(to: Way) => setWay(to)} options={[{ id: 'flip', label: 'Flip between them', icon: GalleryHorizontal }, { id: 'side', label: 'Side by side', icon: LayoutGrid }, { id: 'differences', label: 'Only the differences', icon: Blend }]} />
          <ViewMenu kind={kind} size={size} spec={artifact?.spec} one />
        </>
      } />
      <div className="fb-solo">
        {way === 'flip' ? (
          <Pile {...shown} cards={cards} at={at} example={example} epoch={epoch} quick />
        ) : (
          <Pair {...shown} cards={cards} example={example} epoch={epoch} paper={single} width={widthIn(look, kind, size)} over={way === 'differences'} />
        )}
      </div>
      <Strip {...shown} cards={cards} at={way === 'flip' ? at : ''} example={example} paper={single} questions={[]} picked={none} chosen={() => false} best={() => false} label="The design and your app" where={<span>Design and app</span>} ask={() => {}} choose={show}>
        <Button onClick={close}>Close</Button>
      </Strip>
    </>
  );
}
