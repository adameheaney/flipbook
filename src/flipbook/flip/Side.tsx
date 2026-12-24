import { useId, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { Decision, Kind, Run } from '../../types';
import { Rounds, Versions } from '../item/HistoryTabs';
import type { Story } from '../item/useStory';
import { Check, PanelRightClose, Trash2, X } from '../icons';
import type { Place } from '../shell/address';
import { useTools } from '../shell/context';
import { Button, IconButton, Kbd, Segments, TextLink } from '../ui';
import { AgentsPick } from './AgentsPick';
import { NOW, type Card, type Example } from './cards';

type SideProps = { story: Story; place: Place; kind: Kind; name: string; run?: Run; at: string; paper: 'light' | 'dark'; tokens: string; land: (run: Run, variant: string) => void; hide: () => void; details: (box: HTMLElement | null) => void };

export function Side({ story, hide, details, ...rest }: SideProps) {
  const { look: looks } = useTools();
  const { tab } = useSyncExternalStore(looks.subscribe, looks.get);
  const panel = useId();
  const versions = story.versions?.versions ?? [];
  return (
    <aside className="fb-side" aria-label="About this design" data-ground="panel">
      <header>
        <Segments label="Panel" panel={panel} value={tab} onChange={(to) => looks.set({ tab: to })} options={[{ id: 'details', label: 'Details' }, { id: 'rounds', label: 'Rounds', count: story.rounds.length }, { id: 'versions', label: 'Versions', count: versions.length }]} />
        <IconButton label="Hide panel" icon={PanelRightClose} onClick={hide} />
      </header>
      <div key={tab} ref={tab === 'details' ? details : undefined} id={panel} role="tabpanel" aria-labelledby={`${panel}-${tab}`} tabIndex={-1}>
        {tab !== 'details' && story.failed && (
          <p className="fb-side-none">
            This didn’t load. {story.failed} <TextLink onClick={() => void story.again()}>Try again</TextLink>
          </p>
        )}
        {tab === 'rounds' && <Rounds story={story} {...rest} />}
        {tab === 'versions' && <Versions story={story} {...rest} />}
      </div>
    </aside>
  );
}

export function TryIt({ examples, example, keys = true, tryWith }: { examples: Example[]; example: string; keys?: boolean; tryWith: (id: string) => void }) {
  if (examples.length < 2) return null;
  return (
    <section>
      <h3>Try it with</h3>
      <div className="fb-lines">
        {examples.map((x, i) => (
          <button key={x.id} type="button" aria-pressed={x.id === example} title={x.about || undefined} onClick={() => tryWith(x.id)}>
            {x.label}
            {keys && i < 9 && <Kbd>{i + 1}</Kbd>}
          </button>
        ))}
      </div>
    </section>
  );
}

type AboutProps = {
  title: string;
  card?: Card;
  run?: Run;
  question?: Decision;
  questions: Decision[];
  best: { variant: string; why: string } | null;
  names: Map<string, string>;
  picked: (n: number) => string;
  open: boolean;
  gone: boolean;
  busy: boolean;
  ask: (n: number) => void;
  dismissRound: () => void;
  removeRound: () => void;
  children: ReactNode;
};

export function About({ title, card, run, question, questions, best, names, picked, open, gone, busy, ask, dismissRound, removeRound, children }: AboutProps) {
  const now = card?.id === NOW;
  const compared = now && Boolean(run);
  return (
    <>
      <h2>{question ? question.question || question.name : card && !now ? card.name : title}</h2>
      {question && card && !now && <h3 className="fb-side-name">{`${card.tag}, ${card.name}`}</h3>}
      {(compared || card?.idea) && <p>{compared ? 'The approved design, to compare against.' : card!.idea}</p>}
      {best && card?.id === best.variant && (
        <AgentsPick why={best.why} />
      )}
      {questions.length > 0 && (
        <section>
          <h3>Your picks</h3>
          <div className="fb-lines">
            {questions.map((q) => {
              const id = picked(q.n);
              return (
                <button key={q.n} type="button" onClick={() => ask(q.n)}>
                  <b>{q.name}</b>
                  <small data-ok={id || undefined}>
                    {id && <Check aria-hidden />}
                    {id ? `${id.toUpperCase()}, ${names.get(id) ?? ''}` : 'Not picked'}
                  </small>
                </button>
              );
            })}
          </div>
        </section>
      )}
      {run?.brief && (
        <section>
          <h3>The request</h3>
          <p className="fb-request">{run.brief}</p>
        </section>
      )}
      {children}
      {(open || gone) && (
        <section>
          <h3>{open ? 'Not what you wanted?' : 'Don’t need this round?'}</h3>
          {open ? (
            <Button look="danger" icon={X} aria-disabled={busy} onClick={dismissRound}>
              Dismiss round
            </Button>
          ) : (
            <Button look="danger" icon={Trash2} aria-disabled={busy} onClick={removeRound}>
              Delete round
            </Button>
          )}
        </section>
      )}
    </>
  );
}
