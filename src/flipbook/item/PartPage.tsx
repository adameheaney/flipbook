import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import { Kbd } from '../ui';
import { Preview } from '../../preview/Preview';
import { designIn } from '../../designs/client';
import type { Measured } from '../../designs/wire';
import type { Artifact, Spec } from '../../types';
import type { Card } from '../flip/cards';
import { Pins } from '../flip/Comments';
import { Thumb, useNear } from '../flip/Design';
import { Cover, useDrawing, useFailure } from '../flip/Cover';
import { calm } from '../flip/Deck';
import { papersOf } from '../flip/look';
import { useLive, useTools } from '../shell/context';
import { isAdvised, ownStates, partExamples, usersOf, type PartExample, type Played } from './play';
import { setReacts } from './reacts';
import { Tiles } from './Tiles';

type Shown = { card: Card; name: string; tokens: string; vars: Record<string, string> };
const SMALL = { w: 280, h: 72 };

const isSmall = (seen: Measured, was: boolean) => seen.count > 0 && seen.widest <= SMALL.w && seen.tallest <= SMALL.h * (was ? 2 : 1);
const paperIn = ({ paper }: Measured) => (/^rgba\(.*, 0\)$/.test(paper) ? '' : paper);

type Paper = 'light' | 'dark';
type BenchProps = Shown & { example: string; paper: 'light' | 'dark'; width: number; epoch: number; played: Played; small: boolean; onDrawn: (small: boolean, paper: string) => void };

function Bench({ card, name, tokens, vars, example, paper, width, epoch, played, small, onDrawn }: BenchProps) {
  const box = useRef<HTMLDivElement>(null);
  const drawing = useDrawing(card.dir, name, example, played.override);
  const { waiting, failed } = drawing;
  const drawn = useRef(onDrawn);
  drawn.current = onDrawn;
  const smallNow = useRef(small);
  smallNow.current = small;
  useEffect(() => {
    if (waiting || failed) return;
    let outgrew = false;
    return designIn(box.current?.querySelector('iframe'))?.watch((seen) => {
      if (seen.count) setReacts(card.dir, seen.reacts);
      const fits = isSmall(seen, smallNow.current);
      if (smallNow.current && !fits) outgrew = true;
      drawn.current(fits && !outgrew, paperIn(seen));
    });
  }, [waiting, failed, example, card.mark, tokens, JSON.stringify(played)]);
  return (
    <div ref={box} className="fb-bench-half" data-paper={paper} data-framed={width || undefined} data-small={(small && !width) || undefined} data-covered={waiting || Boolean(failed) || undefined}>
      <Cover name={name} dir={card.dir} drawing={drawing} />
      <div inert={Boolean(failed)}>
        <Preview key={`${paper}|${epoch}|${drawing.turn}`} dir={card.dir} name={name} mode="single" state={example} version={`${tokens}-bench-${card.mark}`} theme={paper} plays="cued" vars={vars} override={played.override} force={played.force} frameWidth={width || undefined} onWait={drawing.onWait} onFail={drawing.onFail} onCrash={drawing.onCrash} />
      </div>
      <Pins card={card} name={name} example={example} paper={paper} width={width} waiting={waiting} failed={Boolean(failed)} box={box} drawn={`${epoch}|${drawing.turn}|${small}|${width}`} />
    </div>
  );
}

function StateFace({ card, name, tokens, vars, id, label, paper }: Shown & { id: string; label: string; paper: 'light' | 'dark' }) {
  const { box, near, tall } = useNear();
  return (
    <article ref={box} data-paper={paper} style={near || !tall ? undefined : { minHeight: tall }}>
      <h3>{label}</h3>
      <div>{near && <Preview key={paper} dir={card.dir} name={name} mode="single" state={id} version={`${tokens}-state-${card.mark}`} theme={paper} vars={vars} still />}</div>
    </article>
  );
}

const Advice = ({ example, id }: { example: PartExample; id: string }) => {
  const said = ([['Use it for', example.when], ['Not for', example.notFor], ['Wording', example.wording]] as const).filter(([, text]) => text);
  return said.length > 0 && (
    <dl id={id}>
      {said.map(([title, text]) => (
        <div key={title}>
          <dt>{title}</dt>
          <dd>{text}</dd>
        </div>
      ))}
    </dl>
  );
};

type PartPageProps = Shown & { artifact: Artifact; spec: Spec; example: string; tryWith: (id: string) => void; played: Played; epoch: number };

export function PartPage({ artifact, spec, example, tryWith, played, epoch, ...shown }: PartPageProps) {
  const { look: looks } = useTools();
  const { project } = useLive();
  const look = useSyncExternalStore(looks.subscribe, looks.get);
  const [small, setSmall] = useState(false);
  const [papers, setPapers] = useState<Partial<Record<Paper, string>>>({});
  const failed = useFailure(shown.card.dir);
  const examples = partExamples(spec);
  const at = examples.find((e) => e.id === example) ?? examples[0];
  const states = ownStates(spec);
  const users = usersOf(artifact, project!.artifacts);
  const single = look.paper === 'dark' ? 'dark' : 'light';
  const bench = useRef<HTMLDivElement>(null);
  const advised = examples.some(isAdvised);
  const tryHere = (id: string) => {
    tryWith(id);
    bench.current?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
  };
  const groups = ([['Use cases', examples.filter((e) => !e.edge)], ['Edge cases', examples.filter((e) => e.edge)]] as const).filter(([, list]) => list.length);
  return (
    <div className="fb-part" data-small={small || undefined} data-advised={advised || undefined} style={{ ...(papers.light && { '--fb-paper-light': papers.light }), ...(papers.dark && { '--fb-paper-dark': papers.dark }) } as CSSProperties}>
      <div ref={bench} className="fb-bench">
        {papersOf(look.paper).map((paper) => <Bench key={paper} {...shown} example={at.id} paper={paper} width={look.part} epoch={epoch} played={played} small={small} onDrawn={(fits, color) => {
          setSmall(fits);
          if (color) setPapers((was) => (was[paper] === color ? was : { ...was, [paper]: color }));
        }} />)}
      </div>
      {!failed && (spec.examples?.length ?? 0) > 0 && (
        <div className="fb-examples">
          {groups.map(([title, list]) => (
            <section key={title} data-advised={list.some(isAdvised) || undefined} style={{ flexGrow: list.length }}>
              <h2>{title}</h2>
              <div>
                {list.map((e) => (list.some(isAdvised) ? (
                  <article key={e.id} className="fb-use" data-on={e.id === at.id || undefined}>
                    <button type="button" className="fb-tile" aria-label={e.label} aria-describedby={isAdvised(e) ? `fb-advice-${e.id}` : undefined} aria-pressed={e.id === at.id} onClick={() => tryHere(e.id)}>
                      <Thumb {...shown} kind="component" example={e.id} paper={single} />
                    </button>
                    <div>
                      <h3>{e.label}</h3>
                      <Advice example={e} id={`fb-advice-${e.id}`} />
                    </div>
                  </article>
                ) : (
                  <button key={e.id} type="button" className="fb-tile" aria-pressed={e.id === at.id} onClick={() => tryHere(e.id)}>
                    <Thumb {...shown} kind="component" example={e.id} paper={single} />
                    <span><b>{e.label}</b></span>
                  </button>
                )))}
              </div>
            </section>
          ))}
        </div>
      )}
      {!failed && states.length > 0 && (
        <section>
          <h2>Every state</h2>
          <div className="fb-states">
            {states.map((s) => <StateFace key={s.id} {...shown} {...s} paper={single} />)}
          </div>
        </section>
      )}
      {users.length > 0 && (
        <section>
          <h2>Where it’s used</h2>
          <Tiles items={users} current="" />
        </section>
      )}
    </div>
  );
}

export function Situations({ card, name, tokens, vars, examples, example, tryWith }: Shown & { examples: PartExample[]; example: string; tryWith: (id: string) => void }) {
  const { look: looks } = useTools();
  const { paper } = useSyncExternalStore(looks.subscribe, looks.get);
  const failed = useFailure(card.dir);
  if (failed || examples.length < 2 || card.state !== 'ready') return null;
  return (
    <section className="fb-situations" aria-label="Examples">
      <h3>Examples</h3>
      <div>
        {examples.slice(0, 9).map((e, i) => (
          <button key={e.id} type="button" className="fb-tile" aria-pressed={e.id === example} title={e.about || undefined} onClick={() => tryWith(e.id)}>
            <Thumb card={card} name={name} tokens={tokens} vars={vars} kind="component" example={e.id} paper={paper === 'dark' ? 'dark' : 'light'} />
            <span>
              <Kbd>{i + 1}</Kbd>
              <b>{e.label}</b>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
