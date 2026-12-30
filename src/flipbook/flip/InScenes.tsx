import { memo, useState } from 'react';
import { shellPreviewKey } from '../../shells';
import { itemDrawKey } from '../../tokenShowcase';
import { useLive } from '../shell/context';
import { spoken } from '../shell/places';
import { useAnswer } from '../shell/useAnswer';
import { Button, Segments } from '../ui';
import { Modal } from '../ui/Dialog';
import { examplesOf, nowCard, type Card } from './cards';
import { Thumb } from './Design';
import { inScenesSaid } from './found';

type Tried = { name: string; dir: string; mark: string };

export const InScenes = memo(function InScenes({ run, card, name, tokens, paper, whole, tuned }: { run: string; whole: boolean; tuned: boolean; card: Card; name: string; tokens: string; paper: 'light' | 'dark' }) {
  const { artifacts } = useLive().project!;
  const { data } = useAnswer<{ scenes: Tried[] }>(`versions/tried?run=${encodeURIComponent(run)}&variant=${encodeURIComponent(card.id)}`, 'runs', 'artifacts');
  const [open, setOpen] = useState('');
  const [picked, setPicked] = useState('');
  const scenes = (data?.scenes ?? []).flatMap((s) => {
    const artifact = artifacts.find((a) => a.kind === 'page' && a.name === s.name);
    const now = nowCard(artifact);
    if (!artifact || !now) return [];
    const mark = itemDrawKey(artifact.spec, shellPreviewKey(artifact.spec, artifacts, 'page'));
    const examples = examplesOf(artifact.spec);
    const shown = { name: s.name, kind: 'page' as const, tokens, paper, example: examples[0]?.id ?? '' };
    return [{ ...shown, examples, now: { ...now, mark }, tried: { ...card, dir: s.dir, mark: `${s.mark}-${mark}`, size: now.size } }];
  });
  if (!scenes.length) return null;
  const at = scenes.find((s) => s.name === open);
  const example = at?.examples.some((e) => e.id === picked) ? picked : (at?.example ?? '');
  const said = inScenesSaid({ tag: card.tag, scene: spoken(open), whole, tuned });
  return (
    <section className="fb-situations" aria-label={`${card.tag} in your scenes`}>
      <h3>{`${card.tag} in your scenes${tuned ? ', without your tuning' : ''}`}</h3>
      <div>
        {scenes.map(({ now, tried, examples, ...s }) => (
          <button key={s.name} type="button" className="fb-tile" onClick={() => {
            setOpen(s.name);
            setPicked(s.example);
          }}>
            <Thumb {...s} card={tried} />
            <span><b>{spoken(s.name)}</b></span>
          </button>
        ))}
      </div>
      <Modal open={Boolean(at)} label={`${spoken(name)} ${card.tag} in ${spoken(open)}`} className="fb-tried" onClose={() => setOpen('')}>
        {at && (
          <>
            <h2>{spoken(at.name)}</h2>
            <p>{said}</p>
            {at.examples.length > 1 && <Segments label="Example" value={example} onChange={setPicked} options={at.examples.map((e) => ({ id: e.id, label: e.label }))} />}
            <div className="fb-tried-pair">
              {[{ said: 'Now', card: at.now }, { said: `With ${card.tag}${tuned ? ', not tuned' : ''}`, card: at.tried }].map((side) => (
                <figure key={side.said}>
                  <Thumb key={example} name={at.name} kind={at.kind} tokens={tokens} paper={paper} example={example} card={side.card} />
                  <figcaption>{side.said}</figcaption>
                </figure>
              ))}
            </div>
            <footer><Button onClick={() => setOpen('')}>Close</Button></footer>
          </>
        )}
      </Modal>
    </section>
  );
});
